import "server-only";
import { createHash, randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/tokens";
import { sendWhatsApp, type SendResult } from "@/lib/whatsapp";

/** Phone sign-in codes: 6 digits, valid 10 minutes, 5 attempts, one new code per minute. */
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_AFTER_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

const hashCode = (phone: string, code: string) => createHash("sha256").update(`${phone}:${code}`, "utf8").digest("hex");

/** True when codes can actually reach guests (otherwise they are only printed in development). */
export function otpProviderConfigured() {
  return env.otpChannel === "whatsapp" ? env.whatsapp.configured && Boolean(env.whatsapp.otpTemplate) : env.twilio.configured;
}

export async function issueOtp(phone: string): Promise<{ ok: true } | { ok: false; reason: "too_soon" | "send_failed" }> {
  const d = await db();
  const existing = await d.otpCodes.findOne({ _id: phone });
  if (existing && Date.now() - existing.created_at.getTime() < RESEND_AFTER_MS) return { ok: false, reason: "too_soon" };

  const testCode = env.otpTestCodes.get(phone);
  const code = testCode ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = new Date();
  await d.otpCodes.replaceOne(
    { _id: phone },
    { code_hash: hashCode(phone, code), attempts: 0, created_at: now, expires_at: new Date(now.getTime() + CODE_TTL_MS) },
    { upsert: true },
  );
  if (testCode) return { ok: true };

  const sent = await deliver(phone, code);
  if (!sent.ok) {
    console.error("[otp] send failed", sent.error);
    await d.otpCodes.deleteOne({ _id: phone });
    return { ok: false, reason: "send_failed" };
  }
  return { ok: true };
}

/** Checks a code. Every attempt is counted before comparing, and a correct code works once. */
export async function verifyOtp(phone: string, code: string) {
  const d = await db();
  const pending = await d.otpCodes.findOneAndUpdate(
    { _id: phone, expires_at: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (!pending || !safeEqual(pending.code_hash, hashCode(phone, code))) return false;
  const used = await d.otpCodes.deleteOne({ _id: phone, code_hash: pending.code_hash });
  return used.deletedCount === 1;
}

async function deliver(phone: string, code: string): Promise<SendResult> {
  if (otpProviderConfigured()) {
    return env.otpChannel === "whatsapp"
      ? sendWhatsApp(phone, {
          template: { name: env.whatsapp.otpTemplate, language: env.whatsapp.otpLanguage, bodyParams: [code], buttonParams: [code] },
        })
      : sendSms(phone, `${code} is your wedding invitation code. It expires in 10 minutes.`);
  }
  if (!env.isProduction) {
    console.info(`[otp] No ${env.otpChannel} provider configured. Sign-in code for ${phone}: ${code}`);
    return { ok: true, id: "dev-console" };
  }
  return { ok: false, error: `No ${env.otpChannel === "whatsapp" ? "WhatsApp OTP template" : "SMS provider"} configured`, retryable: false };
}

/** Sends an SMS through the Twilio REST API. */
async function sendSms(to: string, body: string): Promise<SendResult> {
  const { accountSid, authToken, from } = env.twilio;
  const form = new URLSearchParams({ To: to, Body: body });
  form.set(from.startsWith("MG") ? "MessagingServiceSid" : "From", from);
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}` },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (!res.ok || !json.sid) return { ok: false, error: json.message ?? `HTTP ${res.status}`, retryable: res.status >= 500 || res.status === 429 };
    return { ok: true, id: json.sid };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Network error", retryable: true };
  }
}
