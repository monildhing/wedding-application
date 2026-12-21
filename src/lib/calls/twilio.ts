import "server-only";
import { createHmac } from "node:crypto";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/tokens";
import type { CallLanguage } from "@/lib/types";

/** Natural-sounding default voices (Google Chirp3-HD) per language; override with CALL_VOICE_EN_IN etc. */
const DEFAULT_VOICES: Record<CallLanguage, string> = {
  "en-IN": "Google.en-IN-Chirp3-HD-Aoede",
  "hi-IN": "Google.hi-IN-Chirp3-HD-Aoede",
  "gu-IN": "Google.gu-IN-Chirp3-HD-Aoede",
};

export function voiceFor(language: CallLanguage) {
  return env.calls.voice(language) || DEFAULT_VOICES[language];
}

export type DialResult = { ok: true; sid: string } | { ok: false; error: string; retryable: boolean };

/** Places an outbound call; Twilio then fetches the voice webhook when it is answered. */
export async function dial(callId: string, to: string): Promise<DialResult> {
  if (!env.calls.twilioConfigured) return { ok: false, error: "Twilio voice is not configured", retryable: false };
  const base = env.calls.publicUrl;
  const form = new URLSearchParams({
    To: to,
    From: env.calls.from,
    Url: `${base}/api/calls/twilio/voice?call=${callId}`,
    Method: "POST",
    StatusCallback: `${base}/api/calls/twilio/status?call=${callId}`,
    StatusCallbackMethod: "POST",
    // Ring for 30 s before giving up; hang up after 10 minutes whatever happens.
    Timeout: "30",
    TimeLimit: "600",
  });
  for (const event of ["initiated", "ringing", "answered", "completed"]) form.append("StatusCallbackEvent", event);

  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.twilio.accountSid}/Calls.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.twilio.accountSid}:${env.twilio.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
    if (!res.ok || !json.sid) {
      return { ok: false, error: json.message ?? `Twilio error (HTTP ${res.status})`, retryable: res.status >= 500 || res.status === 429 };
    }
    return { ok: true, sid: json.sid };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error", retryable: true };
  }
}

/**
 * Checks X-Twilio-Signature: base64 HMAC-SHA1 (auth token) of the full URL
 * followed by each POST parameter name and value, sorted by name.
 * The URL is rebuilt from CALLS_PUBLIC_URL because that is the address Twilio called.
 */
export function verifyTwilioRequest(pathWithQuery: string, params: URLSearchParams, signature: string | null) {
  if (!signature || !env.twilio.authToken) return false;
  const url = env.calls.publicUrl + pathWithQuery;
  const keys = [...new Set(params.keys())].sort();
  let data = url;
  for (const key of keys) for (const value of params.getAll(key)) data += key + value;
  const expected = createHmac("sha1", env.twilio.authToken).update(data, "utf8").digest("base64");
  return safeEqual(signature, expected);
}

function xml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function say(text: string, language: CallLanguage) {
  return `<Say voice="${xml(voiceFor(language))}" language="${language}">${xml(text)}</Say>`;
}

/** Speaks `text`, then listens for the guest's reply and posts it to `action`. */
export function twimlSayAndListen(text: string, language: CallLanguage, action: string, hints: string[]) {
  const hint = hints.length ? ` hints="${xml(hints.map((h) => h.replace(/,/g, " ").slice(0, 100)).slice(0, 100).join(","))}"` : "";
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather input="speech" action="${xml(action)}" method="POST" language="${language}" speechTimeout="auto" timeout="6" actionOnEmptyResult="true" profanityFilter="false"${hint}>` +
    say(text, language) +
    `</Gather></Response>`
  );
}

export function twimlSayAndHangUp(text: string, language: CallLanguage) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${text ? say(text, language) : ""}<Hangup/></Response>`;
}

export function twimlResponse(body: string) {
  return new Response(body, { status: 200, headers: { "Content-Type": "text/xml; charset=utf-8" } });
}
