import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { SETTINGS_ID, db, newId, noId, nowIso } from "@/lib/db";
import type { CallDoc } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { filterAudience, hotelNameMap, loadFamiliesForMessaging } from "@/lib/messaging";
import { applyRsvp } from "@/lib/rsvp";
import type { Audience, CallLanguage, CallOutcome, CallResponse, CallStatus, CallTravel, CallTurn, Guest, TravelDetails, WeddingSettings } from "@/lib/types";
import { fullName } from "@/lib/utils";
import { DIETS, LANGUAGES, OUTCOMES, PHRASES, TRAVEL_MODES, buildAgentState, greeting, runAgent, type AgentMessage, type ToolOutcome } from "./agent";
import { dial } from "./twilio";

export const ACTIVE_STATUSES: CallStatus[] = ["dialing", "ringing", "in_progress"];
export const OPEN_STATUSES: CallStatus[] = ["queued", ...ACTIVE_STATUSES];
/** Family tags (Edit family → tags) that stop automatic calls. Remove the tag to allow calls again. */
export const NO_CALL_TAGS = ["do-not-call", "wrong-number"];

/** What to say next; `turn` numbers the guest reply the next webhook will carry. */
export type CallReply = { say: string; hangup: boolean; language: CallLanguage; hints: string[]; turn: number };

const PHONE_BUDGET = { totalMs: 12_500, requestMs: 7_000, maxRetries: 1 };
const SIMULATOR_BUDGET = { totalMs: 90_000, requestMs: 45_000, maxRetries: 2 };

// --- Calling hours ---------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");

/** The earliest moment at or after `from` that falls inside calling hours (wedding timezone). */
export function nextCallingTime(from: Date, tz: string): Date {
  const { start, end } = env.calls.hours;
  const hour = Number(formatInTimeZone(from, tz, "H")) + Number(formatInTimeZone(from, tz, "m")) / 60;
  if (hour >= start && hour < end) return from;
  const today = formatInTimeZone(from, tz, "yyyy-MM-dd");
  if (hour < start) return fromZonedTime(`${today}T${pad(start)}:00:00`, tz);
  const tomorrow = formatInTimeZone(new Date(fromZonedTime(`${today}T12:00:00`, tz).getTime() + 86_400_000), tz, "yyyy-MM-dd");
  return fromZonedTime(`${tomorrow}T${pad(start)}:00:00`, tz);
}

export function inCallingHours(now: Date, tz: string) {
  return nextCallingTime(now, tz).getTime() === now.getTime();
}

// --- Choosing who to call ----------------------------------------------------------

function callee<T extends Pick<Guest, "phone" | "is_primary" | "sort_order">>(members: T[]) {
  return [...members].filter((m) => m.phone).sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)[0];
}

/** Who an audience would call, and which families are left out and why. */
export async function planCalls(audience: Audience) {
  const d = await db();
  const [families, hotelNames, privates, open] = await Promise.all([
    loadFamiliesForMessaging(),
    hotelNameMap(),
    d.familyPrivate.find({ tags: { $in: NO_CALL_TAGS } }, { projection: { _id: 1, tags: 1 } }).toArray(),
    d.calls.find({ channel: "twilio", dry_run: false, status: { $in: OPEN_STATUSES } }, { projection: { family_id: 1 } }).toArray(),
  ]);
  const blocked = new Map(privates.map((p) => [p._id, p.tags.find((t) => NO_CALL_TAGS.includes(t))!]));
  const busy = new Set(open.map((c) => c.family_id));

  const targets: { familyId: string; familyName: string; guest: { id: string; first_name: string; phone: string } }[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const f of filterAudience(families, audience, hotelNames)) {
    const person = callee(f.guests);
    if (blocked.has(f.id)) skipped.push({ name: f.name, reason: `tagged “${blocked.get(f.id)}”` });
    else if (busy.has(f.id)) skipped.push({ name: f.name, reason: "a call is already queued" });
    else if (!person) skipped.push({ name: f.name, reason: "no phone number" });
    else targets.push({ familyId: f.id, familyName: f.name, guest: { id: person.id, first_name: person.first_name, phone: person.phone! } });
  }
  return { targets, skipped };
}

function callDoc(p: {
  familyId: string;
  guestId: string;
  phone: string;
  channel: CallDoc["channel"];
  dryRun: boolean;
  language: CallLanguage;
  agentNotes: string | null;
  skipIfResponded: boolean;
  batchId: string | null;
  scheduledFor: string;
  maxAttempts: number;
  createdBy: string | null;
}): CallDoc {
  const id = newId();
  const now = nowIso();
  return {
    _id: id,
    id,
    family_id: p.familyId,
    guest_id: p.guestId,
    to_phone: p.phone,
    channel: p.channel,
    dry_run: p.dryRun,
    language: p.language,
    agent_notes: p.agentNotes,
    skip_if_responded: p.skipIfResponded,
    batch_id: p.batchId,
    status: "queued",
    outcome: null,
    attempts: 0,
    max_attempts: p.maxAttempts,
    attempt_log: [],
    scheduled_for: p.scheduledFor,
    provider_call_id: null,
    started_at: null,
    answered_at: null,
    ended_at: null,
    duration_seconds: null,
    transcript: [],
    responses: [],
    party_size: null,
    extra_guests: null,
    travel: [],
    summary: null,
    callback_at: null,
    follow_up_call_id: null,
    error: null,
    created_at: now,
    agent: null,
    turn: 0,
    silences: 0,
    last_reply: null,
    claim_id: null,
    created_by: p.createdBy,
    updated_at: now,
  };
}

export async function queueCalls(input: {
  audience: Audience;
  language: CallLanguage;
  agentNotes: string | null;
  scheduledFor: string | null;
  createdBy: string | null;
}) {
  const { targets, skipped } = await planCalls(input.audience);
  const batchId = newId();
  const docs = targets.map((t) =>
    callDoc({
      familyId: t.familyId,
      guestId: t.guest.id,
      phone: t.guest.phone,
      channel: "twilio",
      dryRun: false,
      language: input.language,
      agentNotes: input.agentNotes,
      skipIfResponded: input.audience.type === "rsvp_pending",
      batchId,
      scheduledFor: input.scheduledFor ?? nowIso(),
      maxAttempts: env.calls.maxAttempts,
      createdBy: input.createdBy,
    }),
  );
  if (docs.length) await (await db()).calls.insertMany(docs);
  return { queued: docs.length, skipped, batchId };
}

/** A test call to the organiser's own phone, playing a real family's invitation. Nothing is saved. */
export async function queueTestCall(input: { familyId: string; phone: string; language: CallLanguage; agentNotes: string | null; createdBy: string }) {
  const d = await db();
  const members = await d.guests.find({ family_id: input.familyId }, noId).toArray();
  const person = callee(members) ?? members[0];
  if (!person) throw new Error("This family has no members");
  const doc = callDoc({
    familyId: input.familyId,
    guestId: person.id,
    phone: input.phone,
    channel: "twilio",
    dryRun: true,
    language: input.language,
    agentNotes: input.agentNotes,
    skipIfResponded: false,
    batchId: null,
    scheduledFor: nowIso(),
    maxAttempts: 1,
    createdBy: input.createdBy,
  });
  await d.calls.insertOne(doc);
  return doc.id;
}

// --- Dialling ------------------------------------------------------------------------

async function loadSettings() {
  return (await db()).settings.findOne<WeddingSettings>({ _id: SETTINGS_ID }, { projection: { _id: 0, updated_by: 0 } });
}

/**
 * Dials due calls while there are free lines (CALL_MAX_CONCURRENT). Runs from
 * the cron job, after each finished call, and when organisers start calls.
 * Real calls only go out during calling hours and while RSVPs are open;
 * `testCallId` dials one test call regardless.
 */
export async function dispatchDueCalls(opts: { testCallId?: string } = {}): Promise<{ dialled: number; paused?: string }> {
  if (!env.calls.configured) return { dialled: 0, paused: "Calling is not configured" };
  const settings = await loadSettings();
  if (!settings) return { dialled: 0, paused: "Wedding settings are missing" };
  if (!opts.testCallId) {
    if (!settings.rsvp_open) return { dialled: 0, paused: "RSVPs are closed" };
    if (!inCallingHours(new Date(), settings.timezone)) return { dialled: 0, paused: "Outside calling hours" };
  }

  const d = await db();
  let free = env.calls.maxConcurrent - (await d.calls.countDocuments({ channel: "twilio", status: { $in: ACTIVE_STATUSES } }));
  if (free <= 0) return { dialled: 0, paused: "All lines are busy" };
  let dialled = 0;
  while (free > 0 && dialled < 10) {
    const claimId = newId();
    // Claim atomically so overlapping runs never dial the same call twice.
    const call = await d.calls.findOneAndUpdate(
      opts.testCallId
        ? { _id: opts.testCallId, status: "queued" }
        : { channel: "twilio", dry_run: false, status: "queued", scheduled_for: { $lte: nowIso() } },
      { $set: { status: "dialing", claim_id: claimId, updated_at: nowIso() } },
      { sort: { scheduled_for: 1 }, returnDocument: "after" },
    );
    if (!call) break;
    if (await placeCall(call, settings)) {
      free--;
      dialled++;
    }
    if (opts.testCallId) break;
  }
  return { dialled };
}

/** Prepares the agent for one call and dials it. Returns false if the call was called off instead. */
async function placeCall(call: CallDoc, settings: WeddingSettings) {
  const d = await db();
  const now = nowIso();
  const stop = async (set: Partial<CallDoc>) => {
    await d.calls.updateOne({ _id: call.id }, { $set: { ...set, ended_at: now, updated_at: now } });
    return false;
  };

  const [family, members] = await Promise.all([
    d.families.findOne({ _id: call.family_id }, noId),
    d.guests.find({ family_id: call.family_id }, noId).sort({ is_primary: -1, sort_order: 1 }).toArray(),
  ]);
  const person = members.find((m) => m.id === call.guest_id) ?? (call.dry_run ? undefined : callee(members));
  if (!family || !person) return stop({ status: "cancelled", error: "The family or guest no longer exists" });
  if (call.skip_if_responded && members.every((m) => m.rsvp_status !== "pending")) {
    return stop({ status: "cancelled", outcome: "already_responded", summary: "Every member had replied before the call." });
  }
  // Test calls ring the organiser; real calls use the guest's current number.
  const phone = call.dry_run ? call.to_phone : person.phone;
  if (!phone) return stop({ status: "cancelled", error: "The guest has no phone number" });

  const invitations = await d.eventGuests.find({ guest_id: { $in: members.map((m) => m.id) } }, noId).toArray();
  const events = await d.events
    .find({ _id: { $in: [...new Set(invitations.map((i) => i.event_id))] }, is_published: true }, noId)
    .sort({ starts_at: 1 })
    .toArray();
  const agent = buildAgentState({
    settings,
    family,
    members,
    callee: person,
    events,
    invitations,
    language: call.language,
    agentNotes: call.agent_notes,
    now: new Date(),
  });

  // Save the agent before dialling: Twilio may ask for the first words within a second.
  await d.calls.updateOne(
    { _id: call.id },
    { $set: { agent, guest_id: person.id, to_phone: phone, turn: 0, silences: 0, last_reply: null, transcript: [], updated_at: now } },
  );
  const result = await dial(call.id, phone);
  const attempts = call.attempts + 1;
  if (result.ok) {
    await d.calls.updateOne(
      { _id: call.id },
      { $set: { attempts, started_at: nowIso(), updated_at: nowIso() }, $push: { attempt_log: { at: nowIso(), result: "dialled", sid: result.sid } } },
    );
    // The voice webhook may already have stored the call id.
    await d.calls.updateOne({ _id: call.id, provider_call_id: null }, { $set: { provider_call_id: result.sid } });
    return true;
  }
  const retry = result.retryable && attempts < call.max_attempts;
  await d.calls.updateOne(
    { _id: call.id },
    {
      $set: {
        status: retry ? "queued" : "failed",
        attempts,
        error: result.error,
        scheduled_for: retry ? new Date(Date.now() + 10 * 60_000).toISOString() : call.scheduled_for,
        ...(retry ? {} : { ended_at: nowIso() }),
        updated_at: nowIso(),
      },
      $push: { attempt_log: { at: nowIso(), result: `could not dial: ${result.error}` } },
    },
  );
  return false;
}

// --- Twilio status callbacks ------------------------------------------------------------

const UNANSWERED: Record<string, CallStatus> = { busy: "busy", "no-answer": "no_answer", failed: "failed", canceled: "no_answer" };

/** Applies a Twilio call status. Returns true when the line became free. */
export async function handleCallStatus(callId: string, sid: string, twilioStatus: string, durationSeconds: number | null) {
  const d = await db();
  const call = await d.calls.findOne({ _id: callId });
  if (!call || call.channel !== "twilio") return false;
  // Late updates from an earlier attempt of this call are ignored.
  if (call.provider_call_id ? call.provider_call_id !== sid : call.attempt_log.some((a) => a.sid === sid && a.result !== "dialled")) return false;
  const now = nowIso();
  if (!call.provider_call_id) await d.calls.updateOne({ _id: callId, provider_call_id: null }, { $set: { provider_call_id: sid } });

  switch (twilioStatus) {
    case "ringing":
      await d.calls.updateOne({ _id: callId, status: "dialing" }, { $set: { status: "ringing", updated_at: now } });
      return false;
    case "in-progress":
      await d.calls.updateOne(
        { _id: callId, status: { $in: ["dialing", "ringing"] } },
        { $set: { status: "in_progress", answered_at: call.answered_at ?? now, updated_at: now } },
      );
      return false;
    case "completed": {
      if (!ACTIVE_STATUSES.includes(call.status)) return false;
      const spoke = call.transcript.some((t) => t.role === "guest");
      await d.calls.updateOne(
        { _id: callId },
        {
          $set: {
            status: "completed",
            outcome: call.outcome ?? (call.responses.length ? "rsvp_recorded" : spoke ? "no_decision" : "no_response"),
            answered_at: call.answered_at ?? now,
            ended_at: now,
            duration_seconds: durationSeconds,
            claim_id: null,
            updated_at: now,
          },
          $push: { attempt_log: { at: now, result: "answered", sid } },
        },
      );
      return true;
    }
    default: {
      const final = UNANSWERED[twilioStatus];
      if (!final || !ACTIVE_STATUSES.includes(call.status)) return false;
      const settings = await loadSettings();
      // Busy lines are retried sooner than unanswered ones; failures (bad numbers) are not retried.
      const retry = final !== "failed" && call.attempts < call.max_attempts && !call.dry_run;
      const gap = final === "busy" ? 30 * 60_000 : 3 * 60 * 60_000;
      const next = nextCallingTime(new Date(Date.now() + gap), settings?.timezone ?? "Asia/Kolkata").toISOString();
      await d.calls.updateOne(
        { _id: callId },
        {
          $set: {
            status: retry ? "queued" : final,
            provider_call_id: null,
            scheduled_for: retry ? next : call.scheduled_for,
            ended_at: retry ? null : now,
            claim_id: null,
            ...(final === "failed" ? { error: "The call could not be connected" } : {}),
            updated_at: now,
          },
          $push: { attempt_log: { at: now, result: twilioStatus, sid } },
        },
      );
      return true;
    }
  }
}

/** Calls with no news from Twilio for 20 minutes (lost callbacks) are closed so they don't block the lines. */
export async function closeStaleCalls() {
  const d = await db();
  const cutoff = new Date(Date.now() - 20 * 60_000).toISOString();
  const stale = await d.calls.find({ channel: "twilio", status: { $in: ACTIVE_STATUSES }, updated_at: { $lt: cutoff } }).toArray();
  for (const c of stale) {
    const now = nowIso();
    await d.calls.updateOne(
      { _id: c.id, updated_at: c.updated_at },
      c.status === "in_progress"
        ? { $set: { status: "completed", outcome: c.outcome ?? (c.responses.length ? "rsvp_recorded" : "no_decision"), ended_at: now, updated_at: now } }
        : {
            $set: {
              status: "failed",
              error: "Twilio sent no status updates. Check that CALLS_PUBLIC_URL (or NEXT_PUBLIC_SITE_URL) is reachable from the internet.",
              ended_at: now,
              updated_at: now,
            },
          },
    );
  }
  return stale.length;
}

// --- The conversation -----------------------------------------------------------------------

const HANG_UP: CallReply = { say: "", hangup: true, language: "en-IN", hints: [], turn: 0 };

function replyOf(call: CallDoc): CallReply {
  return call.last_reply ? { ...call.last_reply, hints: call.agent?.hints ?? [], turn: call.turn } : { ...HANG_UP, language: call.language };
}

/** Twilio fetched the call's first words: the guest picked up. */
export async function answerCall(callId: string, sid: string): Promise<CallReply> {
  const d = await db();
  const call = await d.calls.findOne({ _id: callId });
  if (!call || call.channel !== "twilio" || (call.provider_call_id && call.provider_call_id !== sid)) return HANG_UP;
  if (call.turn > 0) return replyOf(call);
  if (!call.agent || !ACTIVE_STATUSES.includes(call.status)) return { ...HANG_UP, language: call.language };
  return openConversation(call, sid);
}

async function openConversation(call: CallDoc, sid: string | null): Promise<CallReply> {
  const d = await db();
  const [settings, person, family] = await Promise.all([
    loadSettings(),
    d.guests.findOne({ _id: call.guest_id }, noId),
    d.families.findOne({ _id: call.family_id }, { projection: { side: 1 } }),
  ]);
  if (!settings || !person || !call.agent) return { ...HANG_UP, language: call.language };
  const say = greeting(call.language, settings, person, { side: family?.side ?? "both" });
  const now = nowIso();
  const messages: AgentMessage[] = [
    { role: "user", content: "(The call has connected.)" },
    { role: "assistant", content: [{ type: "text", text: say }] },
  ];
  const reply = { say, hangup: false, language: call.language };
  await d.calls.updateOne(
    { _id: call.id, turn: 0 },
    {
      $set: {
        "agent.messages": messages,
        status: "in_progress",
        answered_at: call.answered_at ?? now,
        ...(sid ? { provider_call_id: sid } : {}),
        transcript: [{ role: "agent", text: say, at: now }],
        turn: 1,
        last_reply: reply,
        updated_at: now,
      },
    },
  );
  return { ...reply, hints: call.agent.hints, turn: 1 };
}

/** The guest's reply to turn `turn` (empty when they said nothing). */
export async function continueCall(callId: string, sid: string, turn: number, speech: string): Promise<CallReply> {
  const d = await db();
  const call = await d.calls.findOne({ _id: callId });
  if (!call || call.channel !== "twilio" || (call.provider_call_id && call.provider_call_id !== sid)) return HANG_UP;
  // A repeated request for a turn already answered gets the same reply.
  if (call.turn !== turn) return replyOf(call);
  // The agent already said goodbye: never start another turn on a call it ended.
  if (!call.agent || call.status !== "in_progress" || call.last_reply?.hangup) return { ...HANG_UP, language: call.language };
  return takeTurn(call, speech, PHONE_BUDGET);
}

const responseSchema = z.object({
  member: z.string(),
  status: z.enum(["attending", "declined", "maybe"]),
  functions: z.array(z.string()).optional(),
  dietary_preference: z.enum(DIETS).optional(),
  dietary_notes: z.string().max(300).optional(),
  accessibility_needs: z.string().max(300).optional(),
});
const journeySchema = z.object({
  date_time: z.string().optional(),
  mode: z.enum(TRAVEL_MODES).optional(),
  carrier: z.string().max(80).optional(),
  point: z.string().max(120).optional(),
});
const toolInputs = {
  record_rsvp: z.object({
    responses: z.array(responseSchema).min(1).max(30),
    party_size: z.number().int().min(0).max(200).optional(),
    extra_guests: z.string().max(300).optional(),
  }),
  record_travel: z.object({
    travellers: z.array(z.string()).min(1).max(30),
    arrival: journeySchema.extend({ from: z.string().max(80).optional(), needs_pickup: z.boolean().optional() }).optional(),
    departure: journeySchema.extend({ to: z.string().max(80).optional(), needs_drop: z.boolean().optional() }).optional(),
    notes: z.string().max(400).optional(),
  }),
  set_language: z.object({ language: z.enum(LANGUAGES) }),
  schedule_callback: z.object({ when: z.string(), note: z.string().max(500).optional() }),
  end_call: z.object({ goodbye: z.string().max(600), outcome: z.enum(OUTCOMES), summary: z.string().max(1500) }),
};

async function takeTurn(call: CallDoc, speech: string, budget: typeof PHONE_BUDGET): Promise<CallReply> {
  const d = await db();
  const agent = call.agent!;
  const messages = [...(agent.messages as AgentMessage[])];
  const added: CallTurn[] = [];
  const state = {
    language: call.language,
    outcome: call.outcome as CallOutcome | null,
    summary: call.summary,
    responses: [...call.responses],
    partySize: call.party_size ?? null,
    extraGuests: call.extra_guests ?? null,
    travel: [...(call.travel ?? [])],
    callbackAt: call.callback_at,
    followUpId: call.follow_up_call_id,
    silences: call.silences,
    error: null as string | null,
  };
  const at = () => nowIso();

  let reply: { say: string; hangup: boolean; error?: string };
  const text = speech.trim();
  if (!text) {
    state.silences++;
    added.push({ role: "event", text: "No reply heard", at: at() });
  } else {
    state.silences = 0;
    added.push({ role: "guest", text, at: at() });
  }

  if (!text && state.silences >= 2) {
    reply = { say: PHRASES[state.language].cantHear, hangup: true };
    messages.push({ role: "user", content: "(Still no reply.)" }, { role: "assistant", content: [{ type: "text", text: reply.say }] });
  } else {
    messages.push({ role: "user", content: text || "(No reply heard. The guest may not have heard you, or may still be thinking.)" });
    if (call.turn >= 20) {
      messages.push({
        role: "system",
        content: "The call has run long. Wrap up now: confirm and record any answers you have, then end the call politely.",
      });
    }
    reply = await runAgent({
      systemPrompt: agent.system_prompt,
      messages,
      language: () => state.language,
      budget,
      executeTool: (block) => executeTool(call, state, block.name, block.input),
    });
    if (reply.error) {
      state.error = reply.error;
      console.error("[calls] agent error", call.id, reply.error);
    }
  }

  if (reply.say) added.push({ role: "agent", text: reply.say, at: at() });
  if (reply.hangup && !state.outcome) {
    state.outcome = state.responses.length ? "rsvp_recorded" : state.error ? "error" : text ? "no_decision" : "no_response";
  }

  const stored = { say: reply.say, hangup: reply.hangup, language: state.language };
  const now = nowIso();
  const ended = reply.hangup && call.channel === "simulator";
  await d.calls.updateOne(
    { _id: call.id, turn: call.turn },
    {
      $set: {
        "agent.messages": messages,
        language: state.language,
        outcome: state.outcome,
        summary: state.summary,
        responses: state.responses,
        party_size: state.partySize,
        extra_guests: state.extraGuests,
        travel: state.travel,
        callback_at: state.callbackAt,
        follow_up_call_id: state.followUpId,
        silences: state.silences,
        turn: call.turn + 1,
        last_reply: stored,
        ...(state.error ? { error: state.error } : {}),
        ...(ended ? { status: "completed", ended_at: now } : {}),
        updated_at: now,
      },
      $push: { transcript: { $each: added } },
    },
  );

  if (reply.hangup && !call.dry_run && (state.outcome === "do_not_call" || state.outcome === "wrong_number")) {
    await stopCallingFamily(call, state.outcome);
  }
  return { ...stored, hints: agent.hints, turn: call.turn + 1 };
}

type TurnState = {
  language: CallLanguage;
  outcome: CallOutcome | null;
  summary: string | null;
  responses: CallResponse[];
  partySize: number | null;
  extraGuests: string | null;
  travel: CallTravel[];
  callbackAt: string | null;
  followUpId: string | null;
};

async function executeTool(call: CallDoc, state: TurnState, name: string, input: unknown): Promise<ToolOutcome> {
  const d = await db();
  const refs = call.agent!.refs;
  switch (name) {
    case "record_rsvp": {
      const parsed = toolInputs.record_rsvp.safeParse(input);
      if (!parsed.success) return { content: `Invalid input: ${parsed.error.issues[0]?.message}`, isError: true };
      const members = await d.guests.find({ family_id: call.family_id }, noId).toArray();
      const invitations = await d.eventGuests.find({ guest_id: { $in: members.map((m) => m.id) } }, noId).toArray();
      const knownEvents = new Set(Object.values(refs.events));

      const problems: string[] = [];
      const answers: CallResponse[] = [];
      for (const r of parsed.data.responses) {
        const member = members.find((m) => m.id === refs.members[r.member.trim().toUpperCase()]);
        if (!member) {
          problems.push(`${r.member} is not a member of this family`);
          continue;
        }
        const invited = new Set(invitations.filter((i) => i.guest_id === member.id && knownEvents.has(i.event_id)).map((i) => i.event_id));
        let eventIds: string[] | null = null;
        if (r.status !== "declined" && r.functions?.length) {
          eventIds = [];
          for (const ref of r.functions) {
            const id = refs.events[ref.trim().toUpperCase()];
            if (id && invited.has(id)) eventIds.push(id);
            else problems.push(`${member.first_name} is not invited to ${ref}`);
          }
        }
        answers.push({
          guest_id: member.id,
          name: fullName(member),
          status: r.status,
          event_ids: eventIds,
          dietary_preference: r.dietary_preference ?? null,
          dietary_notes: r.dietary_notes?.trim() || null,
          accessibility_needs: r.accessibility_needs?.trim() || null,
        });
      }
      if (problems.length) return { content: `Nothing was saved: ${problems.join("; ")}. Check the family list and try again.`, isError: true };

      if (!call.dry_run) {
        await applyRsvp(
          call.family_id,
          answers.map((a) => ({
            guestId: a.guest_id,
            status: a.status,
            events: a.event_ids ? new Set(a.event_ids) : "all",
            // Details are only written when the guest mentioned them.
            ...(a.dietary_preference ? { diet: a.dietary_preference } : {}),
            ...(a.dietary_notes ? { dietNotes: a.dietary_notes } : {}),
            ...(a.accessibility_needs ? { access: a.accessibility_needs } : {}),
          })),
          { markSubmitted: "when_complete", scope: knownEvents },
        );
        const coming = answers.filter((a) => a.status === "attending").length;
        const family = await d.families.findOne({ _id: call.family_id }, { projection: { name: 1 } });
        await logActivity({
          actorUserId: null,
          actorType: "guest",
          action: "rsvp.phone",
          familyId: call.family_id,
          guestId: call.guest_id,
          summary: `${family?.name ?? "A family"} RSVP'd on an AI call: ${coming} attending, ${answers.length - coming} not attending / unsure`,
          metadata: { call_id: call.id },
        });
      }
      for (const a of answers) state.responses = [...state.responses.filter((x) => x.guest_id !== a.guest_id), a];
      if (parsed.data.party_size !== undefined) state.partySize = parsed.data.party_size;
      if (parsed.data.extra_guests?.trim()) state.extraGuests = parsed.data.extra_guests.trim();

      const answered = new Set(state.responses.map((a) => a.guest_id));
      const refOf = Object.fromEntries(Object.entries(refs.members).map(([ref, id]) => [id, ref]));
      const missing = members.filter((m) => !answered.has(m.id) && m.rsvp_status === "pending").map((m) => `${refOf[m.id]} ${m.first_name}`);
      return { content: `Saved.${missing.length ? ` Still no answer for: ${missing.join(", ")}.` : " Every member now has an answer."}` };
    }

    case "record_travel": {
      const parsed = toolInputs.record_travel.safeParse(input);
      if (!parsed.success) return { content: `Invalid input: ${parsed.error.issues[0]?.message}`, isError: true };
      const { travellers, arrival, departure, notes } = parsed.data;
      const members = await d.guests.find({ family_id: call.family_id }, noId).toArray();
      const chosen: Guest[] = [];
      const problems: string[] = [];
      for (const ref of travellers) {
        const member = members.find((m) => m.id === refs.members[ref.trim().toUpperCase()]);
        if (member) chosen.push(member);
        else problems.push(`${ref} is not a member of this family`);
      }

      const settings = await loadSettings();
      const tz = settings?.timezone ?? "Asia/Kolkata";
      const when = (value: string | undefined, label: string) => {
        if (!value?.trim()) return undefined;
        const at = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(value.trim()) ? fromZonedTime(value.trim().replace(" ", "T"), tz) : null;
        if (!at || Number.isNaN(at.getTime())) {
          problems.push(`${label} must be YYYY-MM-DD HH:mm; put a date without a time in notes`);
          return undefined;
        }
        if (at.getTime() < Date.now() - 86_400_000 || at.getTime() > Date.now() + 400 * 86_400_000) problems.push(`${label} ${value} is not a sensible date`);
        return at.toISOString();
      };
      const text = (v: string | undefined) => v?.trim() || undefined;
      // Only what the guest said is written; everything else on file stays as it is.
      const patch = Object.fromEntries(
        Object.entries({
          arrival_at: when(arrival?.date_time, "Arrival time"),
          arrival_mode: arrival?.mode,
          arrival_carrier: text(arrival?.carrier),
          arrival_from: text(arrival?.from),
          arrival_point: text(arrival?.point),
          needs_pickup: arrival?.needs_pickup,
          departure_at: when(departure?.date_time, "Departure time"),
          departure_mode: departure?.mode,
          departure_carrier: text(departure?.carrier),
          departure_to: text(departure?.to),
          departure_point: text(departure?.point),
          needs_drop: departure?.needs_drop,
        }).filter(([, v]) => v !== undefined),
      ) as Partial<Omit<TravelDetails, "guest_id" | "notes" | "pickup_status" | "pickup_details" | "drop_status" | "drop_details" | "updated_at">>;
      const note = text(notes);
      if (!Object.keys(patch).length && !note) problems.push("there are no travel details to save");
      if (problems.length) return { content: `Nothing was saved: ${problems.join("; ")}.`, isError: true };

      const existing = new Map((await d.travel.find({ _id: { $in: chosen.map((m) => m.id) } }).toArray()).map((t) => [t._id, t]));
      for (const m of chosen) {
        const arrive = patch.arrival_at ?? existing.get(m.id)?.arrival_at;
        const leave = patch.departure_at ?? existing.get(m.id)?.departure_at;
        if (arrive && leave && leave <= arrive) {
          return { content: `Nothing was saved: departure must be after arrival for ${m.first_name}. Check the dates with the guest.`, isError: true };
        }
      }

      if (!call.dry_run) {
        const now = nowIso();
        const defaults = {
          arrival_at: null, arrival_mode: null, arrival_carrier: null, arrival_from: null, arrival_point: null, needs_pickup: false,
          departure_at: null, departure_mode: null, departure_carrier: null, departure_to: null, departure_point: null, needs_drop: false,
          notes: null, pickup_status: "pending" as const, pickup_details: null, drop_status: "pending" as const, drop_details: null,
        };
        await d.travel.bulkWrite(
          chosen.map((m) => {
            const before = existing.get(m.id)?.notes;
            const notesValue = note ? [before, `Phone call: ${note}`].filter(Boolean).join("\n").slice(-500) : undefined;
            const set = { ...patch, ...(notesValue ? { notes: notesValue } : {}), updated_by: call.created_by, updated_at: now };
            const onInsert = Object.fromEntries(Object.entries(defaults).filter(([k]) => !(k in set)));
            return { updateOne: { filter: { _id: m.id }, update: { $set: set, $setOnInsert: { guest_id: m.id, ...onInsert } }, upsert: true } };
          }),
        );
        const family = await d.families.findOne({ _id: call.family_id }, { projection: { name: 1 } });
        await logActivity({
          actorUserId: null,
          actorType: "guest",
          action: "travel.phone",
          familyId: call.family_id,
          guestId: call.guest_id,
          summary: `${family?.name ?? "A family"} gave travel details on an AI call for ${chosen.map((m) => m.first_name).join(", ")}`,
          metadata: { call_id: call.id },
        });
      }

      const ids = chosen.map((m) => m.id);
      const entry: CallTravel = {
        guest_ids: ids,
        names: chosen.map((m) => fullName(m)),
        arrival_at: patch.arrival_at ?? null,
        arrival_mode: patch.arrival_mode ?? null,
        arrival_carrier: patch.arrival_carrier ?? null,
        arrival_from: patch.arrival_from ?? null,
        arrival_point: patch.arrival_point ?? null,
        needs_pickup: patch.needs_pickup ?? null,
        departure_at: patch.departure_at ?? null,
        departure_mode: patch.departure_mode ?? null,
        departure_carrier: patch.departure_carrier ?? null,
        departure_to: patch.departure_to ?? null,
        departure_point: patch.departure_point ?? null,
        needs_drop: patch.needs_drop ?? null,
        notes: note ?? null,
      };
      // A later record for the same people replaces the earlier one in the call's summary.
      state.travel = [...state.travel.filter((t) => !t.guest_ids.every((id) => ids.includes(id))), entry];
      const attending = new Set(state.responses.filter((r) => r.status === "attending").map((r) => r.guest_id));
      const covered = new Set(state.travel.flatMap((t) => t.guest_ids));
      const refOf = Object.fromEntries(Object.entries(refs.members).map(([ref, id]) => [id, ref]));
      const left = members.filter((m) => attending.has(m.id) && !covered.has(m.id)).map((m) => `${refOf[m.id]} ${m.first_name}`);
      return { content: `Saved travel for ${chosen.map((m) => m.first_name).join(", ")}.${left.length ? ` No travel details yet for: ${left.join(", ")}.` : ""}` };
    }

    case "set_language": {
      const parsed = toolInputs.set_language.safeParse(input);
      if (!parsed.success) return { content: "Unknown language. Use en-IN, hi-IN or gu-IN.", isError: true };
      state.language = parsed.data.language;
      return { content: `The call is now in ${parsed.data.language}. Continue in that language.` };
    }

    case "schedule_callback": {
      const parsed = toolInputs.schedule_callback.safeParse(input);
      if (!parsed.success) return { content: "Give the time as YYYY-MM-DD HH:mm.", isError: true };
      const settings = await loadSettings();
      const tz = settings?.timezone ?? "Asia/Kolkata";
      const asked = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(parsed.data.when.trim())
        ? fromZonedTime(parsed.data.when.trim().replace(" ", "T"), tz)
        : null;
      if (!asked || Number.isNaN(asked.getTime())) return { content: "Give the time as YYYY-MM-DD HH:mm.", isError: true };
      const at = nextCallingTime(new Date(Math.max(asked.getTime(), Date.now() + 15 * 60_000)), tz);
      state.callbackAt = at.toISOString();
      if (!call.dry_run) {
        const notes = [call.agent_notes, parsed.data.note && `From the previous call: ${parsed.data.note}`].filter(Boolean).join("\n");
        const follow = callDoc({
          familyId: call.family_id,
          guestId: call.guest_id,
          phone: call.to_phone,
          channel: "twilio",
          dryRun: false,
          language: state.language,
          agentNotes: notes || null,
          skipIfResponded: call.skip_if_responded,
          batchId: call.batch_id,
          scheduledFor: state.callbackAt,
          maxAttempts: call.max_attempts,
          createdBy: call.created_by,
        });
        if (call.channel === "twilio") {
          await d.calls.insertOne(follow);
          state.followUpId = follow.id;
        }
      }
      const when = formatInTimeZone(at, tz, "EEEE d MMMM, h:mm a");
      const moved = Math.abs(at.getTime() - asked.getTime()) > 60_000;
      return {
        content: `Call back booked for ${when}.${moved ? ` (Calls are only made between ${env.calls.hours.start}:00 and ${env.calls.hours.end}:00, so the time was adjusted.)` : ""} Now end the call.`,
      };
    }

    case "end_call": {
      const parsed = toolInputs.end_call.safeParse(input);
      if (!parsed.success) return { content: "end_call needs goodbye, outcome and summary.", isError: true };
      state.outcome = parsed.data.outcome === "rsvp_recorded" && !state.responses.length ? "no_decision" : parsed.data.outcome;
      state.summary = parsed.data.summary.trim() || null;
      return { content: "Ending the call.", end: { goodbye: parsed.data.goodbye.trim() } };
    }

    default:
      return { content: `Unknown tool ${name}`, isError: true };
  }
}

/** Honours "don't call again" / "wrong number": tags the family and calls off its queued calls. */
async function stopCallingFamily(call: CallDoc, outcome: "do_not_call" | "wrong_number") {
  const d = await db();
  const tag = outcome === "do_not_call" ? "do-not-call" : "wrong-number";
  const now = nowIso();
  await d.familyPrivate.updateOne(
    { _id: call.family_id },
    { $addToSet: { tags: tag }, $set: { updated_at: now }, $setOnInsert: { family_id: call.family_id, is_vip: false, internal_notes: null } },
    { upsert: true },
  );
  await d.calls.updateMany(
    { family_id: call.family_id, status: "queued", channel: "twilio" },
    { $set: { status: "cancelled", error: `Called off: ${tag}`, updated_at: now } },
  );
}

// --- Simulator (typed conversation in the admin; nothing is saved) ---------------------------------

export async function startSimulation(input: { familyId: string; language: CallLanguage; agentNotes: string | null; createdBy: string }) {
  const d = await db();
  const settings = await loadSettings();
  if (!settings) throw new Error("Wedding settings are missing");
  const [family, members] = await Promise.all([
    d.families.findOne({ _id: input.familyId }, noId),
    d.guests.find({ family_id: input.familyId }, noId).sort({ is_primary: -1, sort_order: 1 }).toArray(),
  ]);
  const person = callee(members) ?? members[0];
  if (!family || !person) throw new Error("Family not found");
  const invitations = await d.eventGuests.find({ guest_id: { $in: members.map((m) => m.id) } }, noId).toArray();
  const events = await d.events
    .find({ _id: { $in: [...new Set(invitations.map((i) => i.event_id))] }, is_published: true }, noId)
    .sort({ starts_at: 1 })
    .toArray();

  const doc = callDoc({
    familyId: family.id,
    guestId: person.id,
    phone: person.phone ?? "",
    channel: "simulator",
    dryRun: true,
    language: input.language,
    agentNotes: input.agentNotes,
    skipIfResponded: false,
    batchId: null,
    scheduledFor: nowIso(),
    maxAttempts: 1,
    createdBy: input.createdBy,
  });
  doc.status = "in_progress";
  doc.started_at = doc.answered_at = nowIso();
  doc.agent = buildAgentState({
    settings,
    family,
    members,
    callee: person,
    events,
    invitations,
    language: input.language,
    agentNotes: input.agentNotes,
    now: new Date(),
  });
  await d.calls.insertOne(doc);
  await openConversation(doc, null);
  return doc.id;
}

export async function simulateReply(callId: string, text: string) {
  const d = await db();
  const call = await d.calls.findOne({ _id: callId, channel: "simulator" });
  if (!call || !call.agent) throw new Error("Test conversation not found");
  if (call.status !== "in_progress") return replyOf(call);
  return takeTurn(call, text, SIMULATOR_BUDGET);
}
